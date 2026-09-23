import { describe, expect, it } from '@jest/globals'
import {
  BRIDGE_QUOTE_UNAVAILABLE_MESSAGE,
  BridgeQuoteUnavailableError,
} from '../../constants/bridgeQuote.js'
import { mapTradingApiQuoteGenerationError } from './handleTradingApiQuoteError.js'

describe('handleTradingApiQuoteError', () => {
  it('should map BridgeQuoteUnavailableError to official errorCode for quote endpoints', () => {
    const mapped = mapTradingApiQuoteGenerationError(new BridgeQuoteUnavailableError())
    expect(mapped).toEqual({
      status: 500,
      body: {
        errorCode: 'BridgeQuoteUnavailable',
        detail: BRIDGE_QUOTE_UNAVAILABLE_MESSAGE,
      },
    })
  })

  it('should use QuoteGenerationError fallback for non-bridge errors on indicative path', () => {
    const mapped = mapTradingApiQuoteGenerationError(new Error('other failure'), 'QuoteGenerationError')
    expect(mapped.body).toEqual({
      errorCode: 'QuoteGenerationError',
      detail: 'other failure',
    })
  })

  it('should use InternalServerError fallback for non-bridge errors on quote path', () => {
    const mapped = mapTradingApiQuoteGenerationError(new Error('other failure'), 'InternalServerError')
    expect(mapped.body).toEqual({
      errorCode: 'InternalServerError',
      detail: 'other failure',
    })
  })

  it('should map NO_ROUTE to 404 ResourceNotFound', () => {
    const err = Object.assign(new Error('No route found'), { code: 'NO_ROUTE' })
    const mapped = mapTradingApiQuoteGenerationError(err)
    expect(mapped).toEqual({
      status: 404,
      body: {
        errorCode: 'ResourceNotFound',
        detail: 'No route found',
      },
    })
  })

  it('should map quote deadline / timeout to 504 RequestDurationLimitReached', () => {
    const mapped = mapTradingApiQuoteGenerationError(
      new Error('quote request deadline exceeded'),
      'InternalServerError',
    )
    expect(mapped).toEqual({
      status: 504,
      body: {
        errorCode: 'RequestDurationLimitReached',
        detail: 'quote request deadline exceeded',
      },
    })
  })
})
