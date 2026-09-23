/** Thrown when external bridge providers fail and placeholder fallback is disabled. */
export const BRIDGE_QUOTE_UNAVAILABLE_MESSAGE =
  'Failed to fetch bridge quote and placeholder fallback is disabled'

/**
 * Domain error for cross-chain bridge quote failure (Trading API `errorCode: BridgeQuoteUnavailable`).
 * Thrown from bridgeService; mapped to HTTP 500 by POST /v1/quote and POST /v1/indicative_quote.
 */
export class BridgeQuoteUnavailableError extends Error {
  readonly errorCode = 'BridgeQuoteUnavailable' as const

  constructor(message: string = BRIDGE_QUOTE_UNAVAILABLE_MESSAGE) {
    super(message)
    this.name = 'BridgeQuoteUnavailableError'
  }
}
