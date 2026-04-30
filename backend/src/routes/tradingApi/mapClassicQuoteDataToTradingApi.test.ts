import { describe, expect, it } from '@jest/globals'

import type { ClassicQuoteData } from '../../services/quoteService.types.js'
import { toTradingApiClassicQuote } from './mapClassicQuoteDataToTradingApi.js'

const minimalClassicData = (): ClassicQuoteData => ({
  blockNumber: '1',
  amount: '1000',
  amountDecimals: '18',
  quote: '2000',
  quoteDecimals: '6',
  quoteGasAdjusted: '2000',
  quoteGasAdjustedDecimals: '6',
  route: [],
  routeString: '',
  gasUseEstimate: '21000',
  gasPriceWei: '3',
  gasUseEstimateUSD: '0.01',
  input: { token: '0xoldin', amount: '1000' },
  output: { token: '0xoldout', amount: '2000' },
  swapper: '0xswapper',
  chainId: 1,
  gasFee: '21000',
  gasFeeUSD: '0.01',
  gasPrice: '3',
  maxFeePerGas: '3',
  maxPriorityFeePerGas: '3',
  txFailureReasons: [],
  priceImpact: 0,
  aggregatedOutputs: [],
})

describe('toTradingApiClassicQuote', () => {
  it('sets gasPrice and gasFee from wei estimate and gas limit', () => {
    const data = minimalClassicData()
    const out = toTradingApiClassicQuote(data, {
      tokenIn: '0xin',
      tokenOut: '0xout',
      chainId: 1,
    })
    expect(out.gasPrice).toBe('3')
    expect(out.gasFee).toBe('63000')
    expect(out.gasFeeUSD).toBe('0.01')
  })

  it('aligns input/output tokens with request params', () => {
    const data = minimalClassicData()
    const out = toTradingApiClassicQuote(data, {
      tokenIn: '0xrequestIn',
      tokenOut: '0xrequestOut',
      chainId: 1,
    })
    expect(out.input?.token).toBe('0xrequestIn')
    expect(out.input?.amount).toBe('1000')
    expect(out.output?.token).toBe('0xrequestOut')
    expect(out.output?.amount).toBe('2000')
  })

  it('preserves non-gas fields from ClassicQuoteData via spread', () => {
    const data = minimalClassicData()
    data.quoteId = 'q1'
    const out = toTradingApiClassicQuote(data, { tokenIn: 'a', tokenOut: 'b', chainId: 1 })
    expect(out.quoteId).toBe('q1')
  })
})
