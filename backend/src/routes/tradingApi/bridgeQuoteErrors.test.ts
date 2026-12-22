import { describe, expect, it } from '@jest/globals'
import {
  BRIDGE_QUOTE_UNAVAILABLE_MESSAGE,
  BridgeQuoteUnavailableError,
  bridgeQuoteUnavailableJson,
  isBridgeQuoteUnavailableError,
} from './bridgeQuoteErrors.js'

describe('bridgeQuoteErrors', () => {
  it('should detect BridgeQuoteUnavailableError instance', () => {
    expect(isBridgeQuoteUnavailableError(new BridgeQuoteUnavailableError())).toBe(true)
  })

  it('should detect bridge quote unavailable by message', () => {
    expect(isBridgeQuoteUnavailableError(new Error(BRIDGE_QUOTE_UNAVAILABLE_MESSAGE))).toBe(true)
    expect(isBridgeQuoteUnavailableError(new Error('other'))).toBe(false)
  })

  it('should detect nested cause', () => {
    const wrapped = new Error('wrapper') as Error & { cause?: unknown }
    wrapped.cause = new BridgeQuoteUnavailableError()
    expect(isBridgeQuoteUnavailableError(wrapped)).toBe(true)
  })

  it('should build BridgeQuoteUnavailable JSON', () => {
    expect(bridgeQuoteUnavailableJson()).toEqual({
      errorCode: 'BridgeQuoteUnavailable',
      detail: BRIDGE_QUOTE_UNAVAILABLE_MESSAGE,
    })
  })
})
