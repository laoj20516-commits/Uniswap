import { describe, expect, it } from '@jest/globals'

import { isClassicUraResponse } from './uraQuoteGuards.js'
import type { ClassicQuoteData, URAQuoteResponse } from './quoteService.types.js'

describe('isClassicUraResponse', () => {
  it('should narrow CLASSIC responses that include route', () => {
    const classic: ClassicQuoteData = {
      requestId: 'r',
      quoteId: 'q',
      blockNumber: '1',
      amount: '1',
      amountDecimals: '18',
      quote: '0',
      quoteDecimals: '18',
      quoteGasAdjusted: '0',
      quoteGasAdjustedDecimals: '18',
      gasUseEstimate: '0',
      gasUseEstimateUSD: '0',
      gasPriceWei: '0',
      gasUseEstimateQuote: '0',
      gasUseEstimateQuoteDecimals: '18',
      route: [],
      routeString: '',
    }
    const ura: URAQuoteResponse = { routing: 'CLASSIC', quote: classic, allQuotes: [] }
    expect(isClassicUraResponse(ura)).toBe(true)
    if (isClassicUraResponse(ura)) {
      expect(ura.quote.route).toEqual([])
      expect(ura.quote.quote).toBe('0')
    }
  })

  it('should reject non-CLASSIC routing', () => {
    const ura = {
      routing: 'BRIDGE' as const,
      quote: { chainId: 1, destinationChainId: 10 },
      allQuotes: [],
    } as URAQuoteResponse
    expect(isClassicUraResponse(ura)).toBe(false)
  })
})
