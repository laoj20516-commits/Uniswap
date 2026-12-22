import {
  BRIDGE_QUOTE_UNAVAILABLE_MESSAGE,
  BridgeQuoteUnavailableError,
} from '../../constants/bridgeQuote.js'

export { BRIDGE_QUOTE_UNAVAILABLE_MESSAGE, BridgeQuoteUnavailableError }

export function isBridgeQuoteUnavailableError(error: unknown): boolean {
  if (error instanceof BridgeQuoteUnavailableError) {
    return true
  }
  if (error instanceof Error) {
    if (error.message.includes(BRIDGE_QUOTE_UNAVAILABLE_MESSAGE)) {
      return true
    }
    const cause = (error as Error & { cause?: unknown }).cause
    if (cause !== undefined && cause !== error) {
      return isBridgeQuoteUnavailableError(cause)
    }
  }
  return false
}

export function bridgeQuoteUnavailableJson(detail?: string): {
  errorCode: 'BridgeQuoteUnavailable'
  detail: string
} {
  return {
    errorCode: 'BridgeQuoteUnavailable',
    detail: detail ?? BRIDGE_QUOTE_UNAVAILABLE_MESSAGE,
  }
}

/** Send official Trading API BridgeQuoteUnavailable (500). Returns true when handled. */
export function sendBridgeQuoteUnavailableResponse(
  res: import('express').Response,
  error: unknown,
): boolean {
  if (!isBridgeQuoteUnavailableError(error)) {
    return false
  }
  const detail = error instanceof Error ? error.message : undefined
  res.status(500).json(bridgeQuoteUnavailableJson(detail))
  return true
}
