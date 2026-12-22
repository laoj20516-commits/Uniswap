import {
  BridgeQuote,
  DutchQuoteV2,
  DutchQuoteV3,
  PriorityQuote,
  QuoteResponse,
  Routing,
} from 'uniswap/src/data/tradingApi/__generated__'
import type { GasEstimate, GasStrategy } from 'uniswap/src/data/tradingApi/types'
import type { TradingApiClassicQuote } from 'uniswap/src/data/tradingApi/types/tradingApiClassicQuote'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'

export type DiscriminatedQuoteResponse =
  | ClassicQuoteResponse
  | DutchQuoteResponse
  | DutchV3QuoteResponse
  | PriorityQuoteResponse
  | BridgeQuoteResponse

export type DutchV3QuoteResponse = QuoteResponse & {
  quote: DutchQuoteV3
  routing: Routing.DUTCH_V3
}

export type DutchQuoteResponse = QuoteResponse & {
  quote: DutchQuoteV2
  routing: Routing.DUTCH_V2
}

export type PriorityQuoteResponse = QuoteResponse & {
  quote: PriorityQuote
  routing: Routing.PRIORITY
}

export type ClassicQuoteResponse = QuoteResponse & {
  quote: TradingApiClassicQuote
  routing: Routing.CLASSIC
}

/** CLASSIC envelope without `quote` body (useTrade `hasTradingApiQuoteBody` guard). */
export type ClassicQuoteEnvelopeMissingBody = {
  requestId: string
  routing: Routing.CLASSIC
  permitData: null
}

export type BridgeQuoteResponse = QuoteResponse & {
  quote: BridgeQuote
  routing: Routing.BRIDGE
}

export type WithV4Flag<T> = T & {
  v4Enabled: boolean
  gasStrategies?: GasStrategy[]
  gasEstimates?: GasEstimate[]
  /** Pre-resolved for swap when quote embeds adapter addresses only. */
  isPermissionedToken?: boolean
  /** Quote path: underlying ERC-20 addresses checked against `/permissions` cache. */
  permissionCheckTokenAddresses?: (string | undefined)[]
  /** Chain id for permission cache lookup (defaults from tokenInChainId on quote). */
  permissionCheckChainId?: number
}

export const getFeatureFlaggedHeaders = (): Record<string, string> => {
  const uniquoteEnabled = getFeatureFlag(FeatureFlags.UniquoteEnabled)
  const viemProviderEnabled = getFeatureFlag(FeatureFlags.ViemProviderEnabled)

  return {
    'x-uniquote-enabled': uniquoteEnabled ? 'true' : 'false',
    'x-viem-provider-enabled': viemProviderEnabled ? 'true' : 'false',
  }
}
