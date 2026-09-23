import { describe, expect, it } from '@jest/globals'
import {
  extractIndicativeOutputAmount,
  resolveIndicativeQuoteRoutingType,
} from './indicativeQuoteHelpers.js'
import type { URAQuoteResponse } from '../../../services/quoteService.types.js'

describe('indicativeQuoteHelpers', () => {
  it('should use BRIDGE routing for cross-chain indicative quotes', () => {
    expect(resolveIndicativeQuoteRoutingType(1, 42161)).toBe('BRIDGE')
    expect(resolveIndicativeQuoteRoutingType(1, 1)).toBe('CLASSIC')
  })

  it('should extract output from CLASSIC and BRIDGE quote responses', () => {
    const classic: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: { quote: '990000000' } as URAQuoteResponse['quote'],
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    }
    expect(extractIndicativeOutputAmount(classic)).toBe('990000000')

    const bridge: URAQuoteResponse = {
      routing: 'BRIDGE',
      quote: {
        output: { token: '0xaf88', amount: '500000000', decimals: '6' },
      } as URAQuoteResponse['quote'],
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    }
    expect(extractIndicativeOutputAmount(bridge)).toBe('500000000')
  })
})
